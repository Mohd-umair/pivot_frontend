import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NO_WORKER_FILTERS, WorkerFilterValue, WorkerFilters } from './worker-filters';

describe('WorkerFilters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
  });
  afterEach(() => vi.useRealTimers());

  function setup(value: WorkerFilterValue = NO_WORKER_FILTERS) {
    const fixture = TestBed.createComponent(WorkerFilters);
    fixture.componentRef.setInput('value', value);
    const changes: WorkerFilterValue[] = [];
    fixture.componentInstance.value.subscribe((v) => changes.push(v));
    fixture.detectChanges();
    vi.advanceTimersByTime(400);
    const host = fixture.nativeElement as HTMLElement;
    const type = (index: number, text: string) => {
      const box = host.querySelectorAll('input')[index];
      box.value = text;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, host, changes, type };
  }

  it('passes typed text on once, after a pause', () => {
    const { changes, type } = setup();
    type(0, '100');
    type(0, '10017');
    type(1, 'khan');
    expect(changes).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(changes).toEqual([{ ...NO_WORKER_FILTERS, employee_no: '10017', name: 'khan' }]);
  });

  it('clears everything at once and offers Clear only while a filter is set', () => {
    const { fixture, host, changes } = setup({
      employee_no: '1',
      name: 'a',
      position: ['p'],
      project: 'x',
    });
    host.querySelector('button')?.click();
    fixture.detectChanges();
    vi.advanceTimersByTime(400);
    expect(changes).toEqual([NO_WORKER_FILTERS]);
    expect([...host.querySelectorAll('input')].map((i) => i.value)).toEqual(['', '']);
    expect(host.querySelector('button')).toBeNull();
  });
});
