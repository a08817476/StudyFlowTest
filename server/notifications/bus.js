const { EventEmitter } = require("events");

const emitter = new EventEmitter();

function emitUserNotificationChanged(userId) {
  if (!userId) return;
  emitter.emit(`user:${userId}`, { type: "changed", ts: Date.now() });
}

function onUser(userId, handler) {
  const eventName = `user:${userId}`;
  emitter.on(eventName, handler);
  return () => emitter.off(eventName, handler);
}

module.exports = {
  emitUserNotificationChanged,
  onUser,
};

