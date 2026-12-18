const studentService = require('../services/studentService');

module.exports = {
    async list(ctx) {
        ctx.body = await studentService.list(ctx.db, ctx.query);
    },

    async get(ctx) {
        ctx.body = await studentService.getById(ctx.db, ctx.params.id);
    },

    async create(ctx) {
        ctx.body = await studentService.create(ctx.db, ctx.request.body);
        ctx.status = 201;
    },

    async update(ctx) {
        ctx.body = await studentService.update(ctx.db, ctx.params.id, ctx.request.body);
    },

    async remove(ctx) {
        ctx.body = await studentService.remove(ctx.db, ctx.params.id);
    },

    async stats(ctx) {
        ctx.body = await studentService.stats(ctx.db);
    },

    async batch(ctx) {
        ctx.body = await studentService.batchCreate(ctx.db, ctx.request.body);
        ctx.status = 201;
    },
};
