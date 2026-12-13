const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const {
  SendLocationMessageRequestSchema,
  WsClientEventSchema,
} = require('../packages/shared/dist/index.js');
const {
  ChatService,
  toChatMessageDto,
} = require('../apps/api/dist/modules/chat/chat.service.js');
const {
  ChatGateway,
} = require('../apps/api/dist/modules/chat/chat.gateway.js');

function createChatHarness(matchOverrides = {}) {
  const incomingId = randomUUID();
  const localId = randomUUID();
  const matchId = randomUUID();
  const messages = [];
  let markedReadFor = null;

  const match = {
    id: matchId,
    match_request_id: randomUUID(),
    incoming_user_id: incomingId,
    local_buddy_user_id: localId,
    status: 'accepted_mutual',
    incoming_decision: 'accept',
    incoming_decided_at: new Date(),
    local_buddy_decision: 'accept',
    local_buddy_decided_at: new Date(),
    rounded_distance_km: 3,
    matched_at: new Date(),
    ended_at: null,
    ended_by_user_id: null,
    proposal_expires_at: new Date(Date.now() + 86_400_000),
    created_at: new Date(),
    updated_at: new Date(),
    is_blocked_or_banned: false,
    ...matchOverrides,
  };

  const repo = {
    async findMatchWithSecurity(id) {
      return id === match.id ? { ...match } : null;
    },
    async findMessagesPage(id, limit, cursor) {
      const filtered = messages
        .filter((m) => m.match_id === id && (!cursor || m.created_at.toISOString() < cursor))
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
      const hasMore = filtered.length > limit;
      const rows = (hasMore ? filtered.slice(0, limit) : filtered).reverse();
      return { rows, hasMore };
    },
    async markMessagesRead(id, readerUserId) {
      markedReadFor = { id, readerUserId };
    },
    async insertMessage(input) {
      const row = {
        id: randomUUID(),
        match_id: input.matchId,
        sender_user_id: input.senderUserId,
        message_type: input.messageType,
        body: input.body,
        shared_location_label: input.sharedLocationLabel,
        location_consent_confirmed: input.locationConsentConfirmed,
        location_expires_at: input.locationExpiresAt,
        read_at: null,
        created_at: new Date(Date.now() + messages.length * 1000),
      };
      messages.push(row);
      return row;
    },
    async listMatchesForUser() {
      return [];
    },
  };

  const service = new ChatService(repo);
  return {
    incomingId,
    localId,
    matchId,
    match,
    messages,
    service,
    getMarkedReadFor: () => markedReadFor,
  };
}

test('ChatService enforces IDOR participant check, mutual accept status, and block/ban guard', async () => {
  const outsiderId = randomUUID();
  const h = createChatHarness();

  await assert.rejects(
    () => h.service.assertActiveChatParticipant(h.matchId, outsiderId),
    (err) => err && err.status === 403,
  );

  const pendingHarness = createChatHarness({ status: 'proposed' });
  await assert.rejects(
    () =>
      pendingHarness.service.assertActiveChatParticipant(
        pendingHarness.matchId,
        pendingHarness.incomingId,
      ),
    (err) => err && err.status === 403,
  );

  const blockedHarness = createChatHarness({ is_blocked_or_banned: true });
  await assert.rejects(
    () =>
      blockedHarness.service.assertActiveChatParticipant(
        blockedHarness.matchId,
        blockedHarness.incomingId,
      ),
    (err) => err && err.status === 403,
  );
});

test('ChatService sends text and consented location_share messages with cursor pagination', async () => {
  const h = createChatHarness();

  // Sending location without explicit consentConfirmed: true must fail Zod validation
  assert.equal(
    SendLocationMessageRequestSchema.safeParse({
      messageType: 'location_share',
      sharedLocationLabel: 'Maxvorstadt, Munich',
      lat: 48.1497,
      lng: 11.5679,
      consentConfirmed: false,
    }).success,
    false,
  );

  await h.service.sendMessage(h.incomingId, h.matchId, {
    messageType: 'text',
    body: 'Hey! Just landed in Munich.',
  });

  await h.service.sendMessage(h.localId, h.matchId, {
    messageType: 'location_share',
    sharedLocationLabel: 'TUM Main Campus, Munich',
    lat: 48.1497,
    lng: 11.5679,
    consentConfirmed: true,
    ttlMinutes: 30,
  });

  const page1 = await h.service.getMessages(h.incomingId, h.matchId, {
    limit: 1,
  });
  assert.equal(page1.messages.length, 1);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.messages[0].messageType, 'location_share');
  assert.equal(page1.messages[0].sharedLocation.label, 'TUM Main Campus, Munich');
  assert.equal(page1.messages[0].sharedLocation.isExpired, false);
  assert.ok(page1.nextCursor);
  assert.deepEqual(h.getMarkedReadFor(), {
    id: h.matchId,
    readerUserId: h.incomingId,
  });

  const page2 = await h.service.getMessages(h.incomingId, h.matchId, {
    limit: 1,
    cursor: page1.nextCursor,
  });
  assert.equal(page2.messages.length, 1);
  assert.equal(page2.hasMore, false);
  assert.equal(page2.messages[0].body, 'Hey! Just landed in Munich.');
});

test('toChatMessageDto hides coordinates once location share expires', () => {
  const expiredRow = {
    id: randomUUID(),
    match_id: randomUUID(),
    sender_user_id: randomUUID(),
    message_type: 'location_share',
    body: JSON.stringify({ lat: 48.1497, lng: 11.5679 }),
    shared_location_label: 'TUM Main Campus',
    location_consent_confirmed: true,
    location_expires_at: new Date(Date.now() - 10_000),
    read_at: null,
    created_at: new Date(Date.now() - 60_000),
  };

  const dto = toChatMessageDto(expiredRow);
  assert.equal(dto.sharedLocation.isExpired, true);
  assert.equal(dto.sharedLocation.lat, 0);
  assert.equal(dto.sharedLocation.lng, 0);
});

test('ChatGateway validates incoming WebSocket frames and broadcasts new_message to both participants', async () => {
  const h = createChatHarness();
  const gateway = new ChatGateway({}, {}, {}, h.service);

  const sentToIncoming = [];
  const sentToLocal = [];

  const mockSocket = (bucket) => ({
    readyState: 1, // WebSocket.OPEN
    send(payload) {
      bucket.push(JSON.parse(payload));
    },
    on() {},
    close() {},
  });

  const wsIncoming = mockSocket(sentToIncoming);
  const wsLocal = mockSocket(sentToLocal);

  gateway.attachClient(h.incomingId, wsIncoming);
  gateway.attachClient(h.localId, wsLocal);

  assert.equal(sentToIncoming[0].event, 'connected');
  assert.equal(sentToLocal[0].event, 'connected');

  // Invalid frame returns error event
  await gateway.handleIncomingFrame(h.incomingId, wsIncoming, '{"event":"bad"}');
  assert.equal(sentToIncoming[1].event, 'error');
  assert.equal(sentToIncoming[1].code, 'VALIDATION_ERROR');

  // Valid send_message broadcasts to both participants
  const frame = WsClientEventSchema.parse({
    event: 'send_message',
    matchId: h.matchId,
    payload: {
      messageType: 'text',
      body: 'Meet at Arcisstraße entrance?',
    },
  });

  await gateway.handleIncomingFrame(
    h.incomingId,
    wsIncoming,
    JSON.stringify(frame),
  );

  const incomingBroadcast = sentToIncoming.find((e) => e.event === 'new_message');
  const localBroadcast = sentToLocal.find((e) => e.event === 'new_message');
  assert.ok(incomingBroadcast);
  assert.ok(localBroadcast);
  assert.equal(incomingBroadcast.message.body, 'Meet at Arcisstraße entrance?');
  assert.equal(localBroadcast.message.id, incomingBroadcast.message.id);
});
