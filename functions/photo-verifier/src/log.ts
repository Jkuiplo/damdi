// Structured JSON logs on stdout, one object per line (same idea as the Java services).
type Level = "DEBUG" | "INFO" | "WARN" | "ERROR";

export function log(level: Level, message: string, fields: Record<string, unknown> = {}): void {
  const line = { "@timestamp": new Date().toISOString(), level, service: "photo-verifier", message, ...fields };
  process.stdout.write(JSON.stringify(line) + "\n");
}
