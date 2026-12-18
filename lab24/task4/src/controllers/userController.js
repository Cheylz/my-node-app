class UserController {
  constructor(service) {
    this.service = service;
    this.list = this.list.bind(this);
    this.search = this.search.bind(this);
    this.stats = this.stats.bind(this);
    this.exportCsv = this.exportCsv.bind(this);
    this.getById = this.getById.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
  }

  async list(ctx) {
    ctx.body = await this.service.list(ctx.state.validated);
  }

  async search(ctx) {
    ctx.body = await this.service.search(ctx.state.validated);
  }

  async stats(ctx) {
    ctx.body = await this.service.getStats();
  }

  async exportCsv(ctx) {
    const csv = await this.service.exportCsv(ctx.state.validated);
    ctx.set('Content-Type', 'text/csv; charset=utf-8');
    ctx.set('Content-Disposition', 'attachment; filename="users.csv"');
    ctx.body = csv;
  }

  async getById(ctx) {
    ctx.body = { data: await this.service.getById(ctx.params.id) };
  }

  async create(ctx) {
    const user = await this.service.create(ctx.state.validated);
    ctx.status = 201;
    ctx.body = { data: user };
  }

  async update(ctx) {
    ctx.body = { data: await this.service.update(ctx.params.id, ctx.state.validated) };
  }

  async remove(ctx) {
    ctx.body = { data: await this.service.remove(ctx.params.id) };
  }
}

module.exports = UserController;
