class ChannelRepository {
  constructor(db) {
    this.db = db;
  }

  addChannel({ channelId, channelUsername = null, channelTitle = null, inviteLink = null, addedBy = null }) {
    this.db
      .prepare(
        `INSERT INTO channel_subscriptions (channel_id, channel_username, channel_title, invite_link, is_active, added_by)
         VALUES (?, ?, ?, ?, 1, ?)
         ON CONFLICT(channel_id) DO UPDATE SET
           channel_username = COALESCE(excluded.channel_username, channel_subscriptions.channel_username),
           channel_title = COALESCE(excluded.channel_title, channel_subscriptions.channel_title),
           invite_link = COALESCE(excluded.invite_link, channel_subscriptions.invite_link),
           is_active = 1`
      )
      .run(String(channelId), channelUsername, channelTitle, inviteLink, addedBy);

    return this.getByChannelId(channelId);
  }

  removeChannel(idOrChannelId) {
    const str = String(idOrChannelId);
    if (/^\d+$/.test(str)) {
      const byRowId = this.db.prepare('DELETE FROM channel_subscriptions WHERE id = ?').run(Number(str));
      if (byRowId.changes > 0) return true;
    }
    const byChannelId = this.db.prepare('DELETE FROM channel_subscriptions WHERE channel_id = ?').run(str);
    return byChannelId.changes > 0;
  }

  getByChannelId(channelId) {
    return this.db
      .prepare('SELECT * FROM channel_subscriptions WHERE channel_id = ?')
      .get(String(channelId)) || null;
  }

  listActiveChannels() {
    return this.db
      .prepare('SELECT * FROM channel_subscriptions WHERE is_active = 1 ORDER BY id ASC')
      .all();
  }

  listAllChannels() {
    return this.db
      .prepare('SELECT * FROM channel_subscriptions ORDER BY id ASC')
      .all();
  }
}

module.exports = { ChannelRepository };
