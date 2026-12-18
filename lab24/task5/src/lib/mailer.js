class Mailer {
  constructor({ logger, maxOutbox = 100 }) {
    this.logger = logger;
    this.maxOutbox = maxOutbox;
    this.outbox = [];
    this.totalSent = 0;
  }

  async send({ to, subject, text }) {
    const message = {
      to,
      subject,
      text,
      sentAt: new Date().toISOString(),
    };
    this.outbox.push(message);
    if (this.outbox.length > this.maxOutbox) {
      this.outbox.splice(0, this.outbox.length - this.maxOutbox);
    }
    this.totalSent += 1;
    this.logger.info(`Email отправлен: ${to} (${subject})`);
    return message;
  }

  async sendWelcome(user) {
    return this.send({
      to: user.email,
      subject: 'Добро пожаловать в систему пользователей',
      text: `Здравствуйте, ${user.name}! Ваш аккаунт зарегистрирован. Группа: ${user.group_name}`,
    });
  }

  async sendProfileUpdated(user) {
    return this.send({
      to: user.email,
      subject: 'Профиль обновлен',
      text: `Здравствуйте, ${user.name}! Данные вашего профиля были изменены.`,
    });
  }

  get sent() {
    return this.totalSent;
  }
}

module.exports = Mailer;
