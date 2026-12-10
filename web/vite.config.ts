import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// /api 프록시 대상. 기본은 작업자 A의 서버(8787). 시험용 스텁은 API_TARGET=http://localhost:8799 처럼 다른 포트로.
const API_TARGET = process.env.API_TARGET ?? "http://localhost:8787";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 상위 node_modules의 패키지(lucide-react 등)가 React를 따로 잡아 두 벌이 되면 흰 화면이 난다 → 한 벌로
  resolve: { dedupe: ["react", "react-dom"] },
  server: {
    port: 5173,
    proxy: { "/api": { target: API_TARGET, changeOrigin: true } },
  },
});
