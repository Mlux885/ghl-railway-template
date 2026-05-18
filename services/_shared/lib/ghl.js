// GoHighLevel API client — native fetch, retry with exponential backoff
const BASE_URL = 'https://services.leadconnectorhq.com';
const API_VERSION = '2021-07-28';

function createGhlClient(apiKey) {
  async function request(method, path, body) {
    const url = `${BASE_URL}${path}`;
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      Version: API_VERSION,
      'Content-Type': 'application/json',
    };

    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(`GHL ${method} ${path} returned ${res.status}: ${text}`);
        }
        return res.json();
      } catch (err) {
        lastError = err;
        if (attempt === 0) await new Promise((r) => setTimeout(r, 2000));
      }
    }
    throw lastError;
  }

  return {
    searchContact(query) {
      return request('GET', `/contacts/?query=${encodeURIComponent(query)}`);
    },
    getContact(contactId) {
      return request('GET', `/contacts/${contactId}`);
    },
    addTag(contactId, tag) {
      return request('POST', `/contacts/${contactId}/tags`, { tags: [tag] });
    },
    removeTag(contactId, tag) {
      return request('DELETE', `/contacts/${contactId}/tags`, { tags: [tag] });
    },
    createNote(contactId, body) {
      return request('POST', `/contacts/${contactId}/notes`, { body });
    },
    updateOpportunity(oppId, data) {
      return request('PUT', `/opportunities/${oppId}`, data);
    },
    sendSms(contactId, message) {
      return request('POST', `/conversations/messages`, {
        type: 'SMS',
        contactId,
        message,
      });
    },
    getConversation(conversationId) {
      return request('GET', `/conversations/${conversationId}`);
    },
    listWorkflows(locationId) {
      return request('GET', `/workflows/?locationId=${encodeURIComponent(locationId)}`);
    },
  };
}

module.exports = { createGhlClient };
