const { Markup } = require('telegraf');

function buildAdminDashboardKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('📊 Bot Statistics', 'adm:stats'),
      Markup.button.callback('👥 User Management', 'adm:users:0')
    ],
    [
      Markup.button.callback('📢 Channel Membership', 'adm:channels'),
      Markup.button.callback('🔌 Music API Management', 'adm:apis')
    ],
    [
      Markup.button.callback('⚙️ Bot Settings', 'adm:settings'),
      Markup.button.callback('📣 Broadcast Messages', 'adm:broadcast')
    ],
    [
      Markup.button.callback('⬇️ Download Statistics', 'adm:downloads'),
      Markup.button.callback('🚨 Error Logs', 'adm:logs:0')
    ],
    [
      Markup.button.callback('🛠 Maintenance Mode', 'adm:maintenance'),
      Markup.button.callback('🏠 Exit Admin', 'menu:home')
    ]
  ]);
}

function buildAdminBackKeyboard(target = 'adm:home') {
  return Markup.inlineKeyboard([
    [Markup.button.callback('⬅️ Back to Admin Panel', target)]
  ]);
}

module.exports = {
  buildAdminDashboardKeyboard,
  buildAdminBackKeyboard
};
