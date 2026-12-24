# PULSO — Estúdio de Dança com Câmera

Jogo de dança mobile-first inspirado em Just Dance + Xbox Kinect usando a câmera do celular (MediaPipe Pose Landmarker), sincronia com vídeos do YouTube, esteira de pictogramas animados, auto-calibração de câmera e pausa inteligente.

## Rodar no GitHub Pages (100% gratuito, sem servidor)

O projeto já está pronto para publicação estática via **GitHub Actions**:

1. Envie este repositório para o GitHub (branch `main`).
2. Vá em **Settings → Pages → Build and deployment → Source** e selecione **GitHub Actions**.
3. O workflow `.github/workflows/deploy.yml` faz o build (`npm run build`) e publica a pasta `dist/` automaticamente.

### O que funciona no GitHub Pages (modo estático no navegador)
- Câmera com rastreamento de corpo inteiro (MediaPipe Pose) e modo braços/selfie
- Auto-calibração de 3 segundos e pausa inteligente ao sair da câmera
- Vídeos do YouTube (embutidos e links colados diretamente)
- Coreografia local automática sincronizada com o BPM quando o backend não estiver ativo + cache em `localStorage`
- Comparação direta com vídeo MP4 local (esqueleto real × esqueleto real)
- Histórico, favoritos, calorias, recordes, modo treino A–B e cards compartilháveis

> **Nota:** Recursos que dependem de servidor Node (salas multiplayer via WebSocket e análise de vídeo com chave Gemini server-side) funcionam automaticamente quando você roda o servidor completo localmente.

## Rodar completo localmente (com IA Gemini + Multiplayer)

```bash
npm install
cp .env.example .env
# Adicione sua GEMINI_API_KEY no arquivo .env
npm run dev
```

Acesse `http://localhost:3000`.
