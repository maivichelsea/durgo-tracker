import { useMemo } from 'react';
import { useStore } from '../store/useStore';
import { categoryById, toCategory, type Category } from './categories';

/** Busca categorías (base y propias) con las propias al día. */
export function useCategoryLookup() {
  const custom = useStore((s) => s.categories);
  return useMemo(() => {
    const own = new Map<string, Category>(custom.map((c) => [c.id, toCategory(c)]));
    return (id: string | null | undefined) => (id ? (categoryById(id) ?? own.get(id) ?? null) : null);
  }, [custom]);
}
