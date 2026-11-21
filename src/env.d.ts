interface AppEnv {DB:D1Database;BUCKET:R2Bucket;ASSETS:{fetch(request:Request):Promise<Response>};GOOGLE_CLIENT_ID?:string;GOOGLE_CLIENT_SECRET?:string;SESSION_SECRET?:string;ALLOWED_EMAILS?:string;APP_URL?:string;GOOGLE_PICKER_API_KEY?:string;GOOGLE_PROJECT_NUMBER?:string;ANTHROPIC_API_KEY?:string;CLAUDE_MODEL?:string;GEMINI_API_KEY?:string;GEMINI_MODEL?:string;OPENAI_API_KEY?:string;OPENAI_MODEL?:string}
declare module 'cloudflare:workers' {export const env:AppEnv}
declare namespace Cloudflare {interface Env extends AppEnv {}}
