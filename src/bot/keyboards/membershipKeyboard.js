const { Markup } = require('telegraf');
const { t } = require('../../i18n');

function resolveChannelUrl(channel) {
  if (channel.invite_link && /^https?:\/\//i.test(channel.invite_link)) {
    return channel.invite_link;
  }
  if (channel.channel_username) {
    return `https://t.me/${channel.channel_username.replace(/^@/, '')}`;
  }
  if (channel.channel_id && channel.channel_id.startsWith('@')) {
    return `https://t.me/${channel.channel_id.slice(1)}`;
  }
  return null;
}

function buildMembershipKeyboard(channels = [], lang = 'en') {
  const rows = [];
  for (const ch of channels) {
    const url = resolveChannelUrl(ch);
    const title = ch.channel_title || ch.channel_username || ch.channel_id;
    if (url) {
      rows.push([Markup.button.url(t(lang, 'forceSubJoinBtn', { title }), url)]);
    }
  }

  rows.push([Markup.button.callback(t(lang, 'forceSubVerifyBtn'), 'verify_membership')]);
  return Markup.inlineKeyboard(rows);
}

module.exports = {
  buildMembershipKeyboard,
  resolveChannelUrl
};
