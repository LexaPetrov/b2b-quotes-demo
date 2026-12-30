/** Ошибка, текст которой можно показать пользователю. */
export class AppError extends Error {
  override name = 'AppError';
}

export class NotFoundError extends AppError {
  override name = 'NotFoundError';
  constructor(message = 'Не найдено') {
    super(message);
  }
}

export class ForbiddenError extends AppError {
  override name = 'ForbiddenError';
  constructor(message = 'Недостаточно прав') {
    super(message);
  }
}
