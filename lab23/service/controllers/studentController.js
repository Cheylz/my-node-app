class StudentController {
  constructor(service) {
    this.service = service;
    this.list = this.list.bind(this);
    this.getById = this.getById.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
    this.search = this.search.bind(this);
    this.stats = this.stats.bind(this);
    this.batchCreate = this.batchCreate.bind(this);
  }

  async list(ctx) {
    ctx.body = await this.service.list(ctx.query);
  }

  async getById(ctx) {
    ctx.body = { data: await this.service.getById(ctx.params.id) };
  }

  async create(ctx) {
    const document = await this.service.create(ctx.request.body);
    ctx.status = 201;
    ctx.body = { data: document };
  }

  async update(ctx) {
    ctx.body = { data: await this.service.update(ctx.params.id, ctx.request.body) };
  }

  async remove(ctx) {
    ctx.body = { data: await this.service.remove(ctx.params.id) };
  }

  async search(ctx) {
    ctx.body = await this.service.search(ctx.query);
  }

  async stats(ctx) {
    ctx.body = await this.service.getStats();
  }

  async batchCreate(ctx) {
    ctx.status = 201;
    ctx.body = await this.service.batchCreate(ctx.request.body);
  }
}

module.exports = StudentController;
