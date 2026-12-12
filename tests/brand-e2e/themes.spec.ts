import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { THEMES } from '../../src/components/themes/theme.config';
const origin = 'http://localhost:3103';
const output =
  '/Users/zhiqian/Documents/ChatGPT/医院私域服务器搭建/outputs/brand-influence-v1/themes';
test('全部主题明暗切换正确，两页卡片、字体、边距及悬停视觉一致', async ({ page }) => {
  const runtime = JSON.parse(readFileSync('../work/brand-e2e-runtime.json', 'utf8'));
  await page.addInitScript(() => {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
  });
  expect(
    (
      await page.request.post('/api/auth/sign-in/username', {
        headers: { origin },
        data: { username: 'brand-admin', password: runtime.password }
      })
    ).ok()
  ).toBeTruthy();
  await page.goto('/dashboard/brand-influence');
  await expect(page.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
  mkdirSync(output, { recursive: true });
  const results = [];
  for (const theme of THEMES) {
    await page.locator('#theme-selector').click();
    await page.getByRole('option', { name: theme.name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.value);
    for (const mode of ['light', 'dark'] as const) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      await expect
        .poll(() => page.locator('html').evaluate((el) => el.classList.contains('dark')))
        .toBe(mode === 'dark');
      const colors = await page.locator('[data-slot=brand-dashboard]').evaluate((root) => {
        const panel = root.querySelectorAll('[data-slot=card]')[4]!;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        const luminance = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const pixel = ctx.getImageData(0, 0, 1, 1).data;
          const v = [...pixel].slice(0, 3).map((c) => {
            const s = c / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722;
        };
        const background = getComputedStyle(root).backgroundColor,
          card = getComputedStyle(panel).backgroundColor,
          border = getComputedStyle(panel).borderTopColor,
          foreground = getComputedStyle(panel).color;
        const gradient = getComputedStyle(panel).backgroundImage;
        const stops =
          gradient === 'none'
            ? [card]
            : [...gradient.matchAll(/(?:oklch|oklab|lab|lch|rgba?|hsla?|color)\([^()]*\)/g)].map(
                (m) => m[0]
              );
        if (!stops.length) throw new Error('无法解析实际渐变色，不能检查文字对比');
        const bg = luminance(background),
          surface = luminance(stops[0]),
          line = luminance(border),
          text = luminance(foreground);
        const contrast = (a: number, b: number) =>
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return {
          background,
          card,
          border,
          foreground,
          bg,
          surface,
          text,
          textContrast: Math.min(...stops.map((color) => contrast(text, luminance(color)))),
          surfaceContrast: contrast(bg, surface),
          borderContrast: contrast(bg, line),
          borderWidth: parseFloat(getComputedStyle(panel).borderTopWidth),
          localDark: root.classList.contains('dark'),
          localTheme: root.hasAttribute('data-theme')
        };
      });
      expect(colors.localDark).toBe(false);
      expect(colors.localTheme).toBe(false);
      expect(colors.textContrast, `${theme.name} ${mode} 卡片文字对比`).toBeGreaterThanOrEqual(4.5);

      if (mode === 'light')
        expect(colors.bg, `${theme.name} 日间背景应为浅色`).toBeGreaterThan(0.5);
      if (['claude', 'vercel'].includes(theme.value)) {
        await page.waitForTimeout(450);
        await page.screenshot({ path: `${output}/${theme.value}-${mode}.png` });
        await page.getByRole('button', { name: '查看豆包监测详情' }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        expect(
          await dialog.evaluate(
            (el) => el.classList.contains('dark') || el.hasAttribute('data-theme')
          )
        ).toBe(false);
        expect(await dialog.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
          await dialog.evaluate((el) => {
            const sample = document.createElement('span');
            sample.style.backgroundColor = 'var(--popover)';
            el.append(sample);
            const color = getComputedStyle(sample).backgroundColor;
            sample.remove();
            return color;
          })
        );
        await page.keyboard.press('Escape');
      }
      const readVisual = async (selector: string) =>
        page.locator(selector).evaluate((root) => {
          const cards = root.querySelectorAll('[data-slot=card]');
          const read = (el: Element, props: string[]) =>
            Object.fromEntries(props.map((p) => [p, getComputedStyle(el).getPropertyValue(p)]));
          const cardProps = [
            'background-color',
            'background-image',
            'border-top-width',
            'border-top-color',
            'border-radius',
            'box-shadow',
            'padding-top',
            'padding-right',
            'padding-bottom',
            'padding-left',
            'row-gap',
            'transition'
          ];
          return {
            metric: read(cards[0], cardProps),
            panel: read(cards[4], cardProps),
            value: read(root.querySelector('[data-slot=dashboard-metric-value]')!, [
              'font-size',
              'font-weight',
              'line-height',
              'letter-spacing',
              'color'
            ]),
            title: read(root.querySelector('h1')!, ['font-size', 'line-height', 'color']),
            frame: read(root.firstElementChild!, [
              'padding-top',
              'padding-right',
              'padding-bottom',
              'padding-left'
            ])
          };
        });
      await page.mouse.move(10, 10);
      const brandVisual = await readVisual('[data-slot=brand-dashboard]');
      await page.goto('/dashboard/activities');
      await expect(page.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
      await expect
        .poll(() => page.locator('html').evaluate((el) => el.classList.contains('dark')))
        .toBe(mode === 'dark');
      const activityVisual = await readVisual('[data-testid=activity-dashboard]');
      expect(brandVisual, `${theme.name} ${mode} 两页应使用同一套视觉属性`).toEqual(activityVisual);
      if (['claude', 'vercel'].includes(theme.value))
        await page.screenshot({ path: `${output}/${theme.value}-${mode}-activities.png` });
      await page.goto('/dashboard/brand-influence');
      await expect(page.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
      results.push({
        theme: theme.value,
        mode,
        ...colors,
        visualMatch: true,
        brandVisual,
        activityVisual
      });
    }
  }
  expect(results).toHaveLength(THEMES.length * 2);
  writeFileSync(`${output}/theme-verification.json`, JSON.stringify(results, null, 2));
});
