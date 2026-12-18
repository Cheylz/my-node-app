const GROUP_NAME = 'ББМО-01-23';
const RAW_GROUP_HEADER = Buffer.from(GROUP_NAME, 'utf8').toString('latin1');

function groupHeaderMiddleware() {
  return async (ctx, next) => {
    await next();
    if (!ctx.res.headersSent) {
      if (ctx.res.hasHeader('Content-Length')) {
        ctx.res.removeHeader('Content-Length');
      }
      ctx.res.writeHead(ctx.status, { 'X-Group': RAW_GROUP_HEADER });
    }
  };
}

module.exports = { GROUP_NAME, groupHeaderMiddleware };
