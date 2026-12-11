'use client';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="initial">
      <section className="login-card card" style={{ maxWidth: 460 }}>
        <img src="/vps-logo.png" alt="Viva para Servir" width="84" height="84" />
        <small className="login-kicker">VPS 2.0 · RECUPERAÇÃO</small>
        <h1>Algo precisou ser recarregado</h1>
        <p className="muted" style={{ marginBottom: 14 }}>
          Ocorreu um erro inesperado ao abrir esta tela. Seus dados continuam salvos com segurança.
        </p>
        {error?.message && (
          <p className="notice" style={{ fontSize: 12.5, wordBreak: 'break-word', marginBottom: 14 }}>
            {error.message}
          </p>
        )}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="button primary" onClick={() => reset()}>
            Tentar novamente
          </button>
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Recarregar aplicativo
          </button>
        </div>
      </section>
    </main>
  );
}
