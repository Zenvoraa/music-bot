module.exports = {
  version: 2,
  name: '002_user_ui_language',
  up(db) {
    const columns = db.prepare('PRAGMA table_info(users)').all();
    const hasUiLang = columns.some((c) => c.name === 'ui_language');
    if (!hasUiLang) {
      db.exec('ALTER TABLE users ADD COLUMN ui_language TEXT DEFAULT NULL;');
    }
  }
};
