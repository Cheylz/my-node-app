class AdminController {
  constructor(userService) {
    this.userService = userService;
    this.list = this.list.bind(this);
  }

  async list(ctx) {
    ctx.body = await this.userService.list(ctx.state.validated);
  }
}

module.exports = AdminController;
