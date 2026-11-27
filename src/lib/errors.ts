// An expected business-rule failure; the message is shown to the user as is.
export class DomainError extends Error {}

export class ForbiddenError extends DomainError {
  constructor() {
    super("Bu işlem için yetkiniz yok.");
  }
}
