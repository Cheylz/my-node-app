class UserController {
  constructor(service) {
    this.service = service;
    this.list = this.list.bind(this);
    this.search = this.search.bind(this);
    this.stats = this.stats.bind(this);
    this.exportUsers = this.exportUsers.bind(this);
    this.importUsers = this.importUsers.bind(this);
    this.uploadAvatar = this.uploadAvatar.bind(this);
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

  async exportUsers(ctx) {
    const { format, ...options } = ctx.state.validated;
    const result = await this.service.exportData(options, format);
    if (format === 'json') {
      ctx.set('Content-Type', 'application/json; charset=utf-8');
      ctx.set('Content-Disposition', 'attachment; filename="users.json"');
      ctx.body = result;
      return;
    }
    ctx.set('Content-Type', 'text/csv; charset=utf-8');
    ctx.set('Content-Disposition', 'attachment; filename="users.csv"');
    ctx.body = result;
  }

  async importUsers(ctx) {
    const result = await this.service.importUsers(ctx.state.validated.users);
    ctx.status = 201;
    ctx.body = result;
  }

  async uploadAvatar(ctx) {
    const user = await this.service.updateAvatar(ctx.params.id, ctx.file);
    ctx.body = { data: user };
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
