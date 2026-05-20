# 🏍️ Moto Rush Kids

Jogo arcade mobile-web (HTML5 Canvas, JS puro). Top-down, controle por toque, vertical.

## Como rodar localmente
Abra `index.html` em qualquer navegador moderno — ou sirva a pasta com qualquer servidor estático:

```
npx serve .
```

## Como publicar na Hostinger

1. Entre no **hPanel** da Hostinger → **Gerenciador de Arquivos**.
2. Vá até `public_html/` (ou a pasta do seu domínio).
3. Faça upload destes 3 arquivos para a raiz:
   - `index.html`
   - `style.css`
   - `game.js`
4. Abra `https://seudominio.com/` no celular. Pronto. 🚀

> Dica: para colocar em um subdiretório, crie `public_html/moto/` e suba os arquivos lá. URL: `https://seudominio.com/moto/`.

Não há build, dependências, nem backend. É 100% estático.

## Controles
- **Arrastar lateral** → muda de pista
- **Arrastar para cima** ou **tocar no topo** → pular (necessário para passar buracos)
- **Toque esquerda/direita** → muda de pista
- Setas do teclado funcionam no desktop (para testes)

## Funcionalidades
- 5 mundos × 10 fases = 50 fases
- Sistema de vidas, moedas, recorde
- 5 motos desbloqueáveis (Garagem)
- Sons gerados via WebAudio (zero arquivos extras)
- Salvamento via LocalStorage
- Vibração em colisões (quando suportado)
- Responsivo + suporte a notch (safe-area-inset)
