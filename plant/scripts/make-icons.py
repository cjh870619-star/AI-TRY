"""13_icon.svg → PNG 아이콘·iOS 시작 이미지(개발 도구, 결과를 저장소에 포함). 필요: pip install playwright, Chrome."""
import pathlib, asyncio
from playwright.async_api import async_playwright
root = pathlib.Path(__file__).resolve().parent.parent
svg = (root / 'public/icons/icon.svg').read_text(encoding='utf-8')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page()
        for size in (180, 192, 512):
            await pg.set_viewport_size({'width': size, 'height': size})
            await pg.set_content(f'<style>html,body{{margin:0}}svg{{width:{size}px;height:{size}px;display:block}}</style>{svg}')
            await pg.screenshot(path=str(root / f'public/icons/icon-{size}.png'))
        # maskable: 안전 영역(80%) 안에 아이콘 그림
        await pg.set_viewport_size({'width': 512, 'height': 512})
        await pg.set_content(f'<style>html,body{{margin:0;background:#2C3E7A}}div{{width:512px;height:512px;display:grid;place-items:center}}svg{{width:410px;height:410px}}</style><div>{svg}</div>')
        await pg.screenshot(path=str(root / 'public/icons/icon-maskable-512.png'))
        # iPhone 6.1형 시작 이미지 1170×2532 (390×844 @3x)
        await pg.set_viewport_size({'width': 390, 'height': 844})
        pg2 = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=3)
        await pg2.set_content(f'<style>html,body{{margin:0;background:#2C3E7A}}div{{width:390px;height:844px;display:grid;place-items:center}}svg{{width:180px;height:180px;border-radius:40px}}</style><div>{svg}</div>')
        await pg2.screenshot(path=str(root / 'public/icons/splash-1170x2532.png'))
        await b.close()
asyncio.run(main())
