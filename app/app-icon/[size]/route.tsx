import { ImageResponse } from "next/og";

export async function GET(_request: Request, ctx: RouteContext<"/app-icon/[size]">) {
  const { size: raw } = await ctx.params;
  const size = raw === "512" ? 512 : 192;
  const s = (n: number) => Math.round((n / 192) * size);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1d4ed8",
        }}
      >
        <div
          style={{
            width: s(112),
            height: s(132),
            borderRadius: s(10),
            background: "white",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: s(8),
          }}
        >
          <div style={{ fontSize: s(64), fontWeight: 800, color: "#1d4ed8", lineHeight: 1 }}>T</div>
          <div style={{ width: s(70), height: s(5), background: "#cbd5e1" }} />
          <div style={{ width: s(70), height: s(5), background: "#cbd5e1" }} />
        </div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
