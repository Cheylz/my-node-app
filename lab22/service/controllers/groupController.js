const groupService = require('../services/groupService');

module.exports = {
    async list(ctx) {
        ctx.body = await groupService.list(ctx.db);
    },

    async create(ctx) {
        ctx.body = await groupService.create(ctx.db, ctx.request.body);
        ctx.status = 201;
    },

    async students(ctx) {
        ctx.body = await groupService.students(ctx.db, ctx.params.id, ctx.query);
    },
};
