import type { NextFunction, Request, Response } from "express";
export declare const AUTH_COOKIE_NAME = "lgc_token";
export declare const PLAYER_AUTH_COOKIE_NAME = "lgc_player_token";
export interface AuthPayload {
    userId: string;
    role: "admin" | "organiser" | "player";
}
export interface AuthenticatedRequest extends Request {
    authUser?: {
        id: string;
        name: string;
        phone: string | null;
        email: string | null;
        role: "admin" | "organiser" | "player";
    };
}
export declare function signAuthToken(payload: AuthPayload): string;
export declare function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void>;
export declare function requirePlayerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void>;
export declare function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void;
//# sourceMappingURL=auth.d.ts.map