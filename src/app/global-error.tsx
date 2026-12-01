"use client";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          backgroundColor: "#0b1120",
          color: "#f8fafc",
          fontFamily:
            '"Segoe UI", "Inter", system-ui, -apple-system, sans-serif',
        }}
      >
        <main
          style={{
            width: "100%",
            maxWidth: "380px",
            padding: "28px 24px",
            borderRadius: "20px",
            border: "1px solid #334155",
            backgroundColor: "#111827",
            textAlign: "center",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: 700 }}>
            Não foi possível abrir o Meu Bolso
          </h1>
          <p
            style={{
              margin: "0 0 20px",
              fontSize: "14px",
              lineHeight: 1.5,
              color: "#94a3b8",
            }}
          >
            Ocorreu um problema temporário ao carregar o aplicativo. Seus dados
            continuam salvos com segurança.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              width: "100%",
              minHeight: "44px",
              border: 0,
              borderRadius: "12px",
              backgroundColor: "#14b8a6",
              color: "#042f2e",
              fontSize: "14px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Tentar novamente
          </button>
        </main>
      </body>
    </html>
  );
}
