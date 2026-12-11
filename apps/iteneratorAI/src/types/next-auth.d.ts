import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Token {
    id: string;
    name: string;
    email: string;
    paidUser: boolean;
  }
  interface Session {
    user: { id: string; name: string?; email: string?; paidUser: boolean };
  }
}
declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    name: string?;
    email: string?;
    paidUser: boolean;
  }
}
