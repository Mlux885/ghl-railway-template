// Slack Web API client — native fetch, non-fatal errors
const BASE_URL = 'https://slack.com/api';

function createSlackClient(botToken) {
  async function call(method, body) {
    try {
      const res = await fetch(`${BASE_URL}/${method}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.ok) {
        console.error(`[slack] ${method} failed: ${json.error}`);
      }
      return json;
    } catch (err) {
      console.error(`[slack] ${method} error: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  return {
    postMessage(channel, text, blocks) {
      return call('chat.postMessage', { channel, text, blocks });
    },
    postThread(channel, threadTs, text) {
      return call('chat.postMessage', { channel, text, thread_ts: threadTs });
    },
    addReaction(channel, timestamp, emoji) {
      return call('reactions.add', { channel, timestamp, name: emoji });
    },
  };
}

module.exports = { createSlackClient };
