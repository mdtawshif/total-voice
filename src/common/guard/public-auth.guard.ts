import { Injectable, CanActivate, ExecutionContext } from "@nestjs/common";

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly validApiKey = process.env.PUBLIC_REQUEST_API_KEY;

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers["x-api-key"];

    return apiKey === this.validApiKey;
  }
}
