package cli.utils

/** Ожидаемая ошибка пользователя: короткое сообщение вместо стектрейса. */
class CliError(
    message: String,
    val hint: String? = null,
    val details: String? = null,
    cause: Throwable? = null,
) : RuntimeException(message, cause)
