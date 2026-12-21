function createUserSyncMiddleware({ repos, config }) {
  return async (ctx, next) => {
    if (ctx.from) {
      const dbUser = repos.users.upsertFromTelegram(ctx.from);
      ctx.state.dbUser = dbUser;
      ctx.state.isAdmin = repos.admins.isAdmin(ctx.from.id, config.adminIds);
    } else {
      ctx.state.dbUser = null;
      ctx.state.isAdmin = false;
    }
    return next();
  };
}

module.exports = { createUserSyncMiddleware };
