class AuthController {
  constructor(service) {
    this.service = service;
    this.register = this.register.bind(this);
    this.login = this.login.bind(this);
    this.refresh = this.refresh.bind(this);
    this.logout = this.logout.bind(this);
  }

  async register(ctx) {
    ctx.status = 201;
    ctx.body = await this.service.register(ctx.state.validated);
  }

  async login(ctx) {
    ctx.body = await this.service.login(ctx.state.validated);
  }

  async refresh(ctx) {
    ctx.body = await this.service.refresh(ctx.state.validated);
  }

  async logout(ctx) {
    ctx.body = await this.service.logout(ctx.state.validated);
  }
}

module.exports = AuthController;
