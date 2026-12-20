// Utilizadores e perfis. As palavras-passe nunca ficam guardadas: só um hash PBKDF2 com sal.
import type { PermissionCode } from "./permissions";
import type { DB, User } from "./types";

const enc = new TextEncoder();
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export function newSalt(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return toHex(a.buffer);
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 150_000, hash: "SHA-256" }, key, 256);
  return toHex(bits);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "A palavra-passe deve ter pelo menos 8 caracteres.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "A palavra-passe deve ter letras e números.";
  return null;
}

export function can(db: DB, user: User | null | undefined, perm: PermissionCode): boolean {
  if (!user || !user.active) return false;
  if (user.role === "ADMIN") return true;
  return (db.perms[user.role] || []).includes(perm);
}

export function randomPassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  let s = [...a].map((x) => chars[x % chars.length]).join("");
  if (!/\d/.test(s)) s = s.slice(0, 9) + "7";
  return s;
}

// Sessão no aparelho (expira em 12 horas)
const KEY = "eventos.sessao.v2";
export function saveSession(userId: string) { localStorage.setItem(KEY, JSON.stringify({ userId, exp: Date.now() + 12 * 3600_000 })); }
export function readSession(): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && s.exp > Date.now()) return s.userId;
  } catch { /* */ }
  return null;
}
export function clearSession() { localStorage.removeItem(KEY); }
