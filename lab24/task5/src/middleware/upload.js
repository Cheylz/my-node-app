const multer = require('@koa/multer');

function avatarUpload({ maxBytes }) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
  }).single('avatar');
}

module.exports = { avatarUpload };
