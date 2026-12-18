class UserController {
  constructor(service) {
    this.service = service;
    this.list = this.list.bind(this);
    this.getById = this.getById.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
  }

  async list(ctx) {
    ctx.body = { data: await this.service.list() };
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
