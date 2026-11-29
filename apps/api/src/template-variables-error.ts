import { BadRequestException, ConflictException } from '@nestjs/common';
import { TemplateVariableError, ProjectValidationError } from '@forgekit/project-core';
export function templateVariablesError(error: unknown): never {
  if (error instanceof ProjectValidationError) throw new BadRequestException(error.message);
  if (error instanceof TemplateVariableError) {
    const payload = { message: error.message, code: error.code, location: error.location, paths: error.paths };
    if (error.code.endsWith('_conflict')) throw new ConflictException(payload);
    throw new BadRequestException(payload);
  }
  throw error;
}
