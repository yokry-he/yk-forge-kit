// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import AppearanceDrawer from '../src/components/AppearanceDrawer.vue';
import { initTheme, useTheme } from '../src/theme/useTheme';

enableAutoUnmount(afterEach);

describe('appearance drawer controls', () => {
  beforeEach(() => {
    localStorage.clear();
    initTheme();
  });

  it('uses distinct controls for layout, surface, radius, font scale, and language', async () => {
    const wrapper = mount(AppearanceDrawer, { props: { open: true } });
    const { theme } = useTheme();

    expect(wrapper.get('[data-testid="appearance-drawer"]').text()).toContain('色彩与模式');
    expect(wrapper.get('[data-testid="appearance-drawer"]').text()).toContain('氛围风格');
    expect(wrapper.find('[data-testid="wallpaper-controls"]').exists()).toBe(false);
    expect(wrapper.findAll('.wire')).toHaveLength(3);
    expect(wrapper.findAll('.surface-tile')).toHaveLength(3);
    expect(wrapper.findAll('.radius-specimen')).toHaveLength(3);
    expect(wrapper.get('[role="slider"]').attributes('aria-valuetext')).toContain('100%');

    await wrapper.get('button[aria-label="背景图"]').trigger('click');
    expect(theme.visualStyle).toBe('wallpaper');
    expect(wrapper.get('[data-testid="wallpaper-controls"]').text()).toContain('晨雾山峦');
    expect(wrapper.get('[data-testid="wallpaper-controls"]').text()).toContain('按配图取色');

    await wrapper.get('button[aria-label="图标轨"]').trigger('click');
    expect(theme.layout).toBe('rail');
    expect(document.documentElement.getAttribute('data-layout')).toBe('rail');

    await wrapper.get('button[aria-label="玻璃"]').trigger('click');
    expect(theme.surface).toBe('glass');

    await wrapper.get('button[aria-label="柔和"]').trigger('click');
    expect(theme.radius).toBe('soft');

    await wrapper.get('button[aria-label="大"]').trigger('click');
    expect(theme.fontScale).toBe('lg');
    expect(wrapper.get('.font-badge').text()).toBe('108%');

    await wrapper.get('[data-testid="appearance-lang"]').setValue('en');
    expect(theme.lang).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });
});
