// Monday.com GraphQL API client — native fetch, rate-limit aware
const ENDPOINT = 'https://api.monday.com/v2';
const API_VERSION = '2023-10';

function createMondayClient(apiToken) {
  async function query(q, variables) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: apiToken,
          'Content-Type': 'application/json',
          'API-Version': API_VERSION,
        },
        body: JSON.stringify({ query: q, variables }),
      });

      if (res.status === 429) {
        lastError = new Error('Monday.com 429 rate limited');
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        throw lastError;
      }

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Monday API returned ${res.status}: ${text}`);
      }

      const json = await res.json();
      if (json.errors) throw new Error(`Monday GraphQL: ${JSON.stringify(json.errors)}`);

      if (json.complexity && json.complexity.after < 100) {
        console.warn(`[monday] complexity budget low: ${json.complexity.after} remaining`);
      }

      return json.data;
    }
    throw lastError;
  }

  return {
    getItem(itemId) {
      return query(`query($id: [ID!]) { items(ids: $id) { id name column_values { id text value } } }`, { id: [String(itemId)] });
    },
    updateColumn(boardId, itemId, columnId, value) {
      return query(
        `mutation($board: ID!, $item: ID!, $col: String!, $val: JSON!) { change_column_value(board_id: $board, item_id: $item, column_id: $col, value: $val) { id } }`,
        { board: String(boardId), item: String(itemId), col: columnId, val: JSON.stringify(value) }
      );
    },
    createUpdate(itemId, body) {
      return query(
        `mutation($item: ID!, $body: String!) { create_update(item_id: $item, body: $body) { id } }`,
        { item: String(itemId), body }
      );
    },
    createItem(boardId, groupId, name, columnValues) {
      return query(
        `mutation($board: ID!, $group: String!, $name: String!, $cols: JSON!) { create_item(board_id: $board, group_id: $group, item_name: $name, column_values: $cols) { id } }`,
        { board: String(boardId), group: groupId, name, cols: JSON.stringify(columnValues) }
      );
    },
    deleteItem(itemId) {
      return query(`mutation($id: ID!) { delete_item(item_id: $id) { id } }`, { id: String(itemId) });
    },
    getBoard(boardId) {
      return query(
        `query($id: [ID!]) { boards(ids: $id) { id name columns { id title type } groups { id title } } }`,
        { id: [String(boardId)] }
      );
    },
    searchItems(boardId, columnId, value) {
      return query(
        `query($board: ID!, $col: String!, $val: CompareValue!) { items_page_by_column_values(board_id: $board, columns: [{column_id: $col, column_values: [$val]}]) { items { id name column_values { id text value } } } }`,
        { board: String(boardId), col: columnId, val: value }
      );
    },
  };
}

module.exports = { createMondayClient };
