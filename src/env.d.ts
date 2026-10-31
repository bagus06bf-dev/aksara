interface AppEnv {DB:D1Database;BUCKET:R2Bucket;ASSETS:{fetch(request:Request):Promise<Response>};GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string;SESSION_SECRET?:string;ALLOWED_EMAILS?:string;APP_URL?:string}
declare module 'cloudflare:workers' {export const env:AppEnv}
declare namespace Cloudflare {interface Env extends AppEnv {}}
