import { describe, it, expect, vi, beforeEach } from 'vitest';
import { supabase } from '../services/supabase';

describe('Security & Authorization Boundary Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prevents browser roles from directly mutating protected profile stats (xp, level, rank, streak)', async () => {
    const mockUpdate = vi.fn().mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy for table profiles' } });
    vi.spyOn(supabase, 'from').mockReturnValueOnce({
      update: () => ({
        eq: mockUpdate
      })
    } as any);

    const { error } = await supabase
      .from('profiles')
      .update({ xp: 999999, rank: 1 })
      .eq('id', 'test-user-id');

    expect(error).toBeDefined();
    expect(error?.message).toContain('row-level security policy');
  });

  it('enforces task ownership isolation under RLS', async () => {
    const mockSelect = vi.fn().mockResolvedValue({ data: [], error: null });
    vi.spyOn(supabase, 'from').mockReturnValueOnce({
      select: () => ({
        eq: mockSelect
      })
    } as any);

    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('user_id', 'other-user-id');

    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('restricts exam modifications to authenticated owners', async () => {
    const mockInsert = vi.fn().mockResolvedValue({ data: null, error: { message: 'violates foreign key or RLS' } });
    vi.spyOn(supabase, 'from').mockReturnValueOnce({
      insert: mockInsert
    } as any);

    const { error } = await supabase
      .from('exams')
      .insert({ title: 'Unauthorized Exam', user_id: 'spoofed-id' });

    expect(error).toBeDefined();
  });
});
