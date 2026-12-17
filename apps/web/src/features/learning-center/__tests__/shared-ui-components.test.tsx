import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, Tabs, TabsContent, TabsList, TabsTrigger, ToastProvider, useToast } from '@vocamori/ui';
import { describe, expect, it, vi } from 'vitest';

describe('shared UI interactions', () => {
  it('lets a dialog close by its named control and Escape', async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open title="Delete Deck" onOpenChange={onOpenChange}>
        This cannot be undone.
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: 'Delete Deck' })).toHaveAttribute('aria-modal', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('traps focus on Tab and restores focus to the trigger on close', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const onOpenChange = vi.fn();
    const view = render(
      <Dialog open title="Confirm" onOpenChange={onOpenChange}>
        <button>First</button>
        <button>Last</button>
      </Dialog>,
    );
    const first = screen.getByRole('button', { name: 'Close dialog' });
    const last = screen.getByRole('button', { name: 'Last' });
    expect(first).toHaveFocus();
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    view.rerender(
      <Dialog open={false} title="Confirm" onOpenChange={onOpenChange}>
        <button>First</button>
      </Dialog>,
    );
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it('respects an explicitly disabled Escape dismissal', () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open title="Confirm" closeOnEscape={false} onOpenChange={onOpenChange}>
        Body
      </Dialog>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('ignores removed tab stops and controls hidden by an ancestor', () => {
    render(
      <Dialog open>
        <a href="#ignored" tabIndex={-1}>
          Not in tab order
        </a>
        <div style={{ display: 'none' }}>
          <button data-modal-initial-focus>Hidden</button>
        </div>
        <button>Visible</button>
      </Dialog>,
    );
    const visible = screen.getByRole('button', { name: 'Visible' });
    expect(visible).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(visible).toHaveFocus();
  });

  it('permits explicitly focused static dialog content outside the tab order', () => {
    render(
      <Dialog open>
        <h2 tabIndex={-1} data-modal-initial-focus>
          Important context
        </h2>
        <button>Continue</button>
      </Dialog>,
    );
    expect(screen.getByRole('heading', { name: 'Important context' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus();
  });

  it('keeps pointer-moved focus inside and gives the top nested dialog Escape', () => {
    const parentClose = vi.fn();
    const childClose = vi.fn();
    const outside = document.createElement('button');
    document.body.append(outside);
    const view = render(
      <Dialog open title="Parent" onOpenChange={parentClose}>
        <button>Parent action</button>
        <Dialog open title="Child" onOpenChange={childClose}>
          <button>Child action</button>
        </Dialog>
      </Dialog>,
    );
    outside.focus();
    expect(screen.getAllByRole('button', { name: 'Close dialog' })[1]).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(childClose).toHaveBeenCalledWith(false);
    expect(parentClose).not.toHaveBeenCalled();
    view.unmount();
    outside.remove();
  });

  it('selects tabs by keyboard and reveals the associated panel', async () => {
    render(
      <Tabs defaultValue="one">
        <TabsList>
          <TabsTrigger value="one">One</TabsTrigger>
          <TabsTrigger value="two">Two</TabsTrigger>
        </TabsList>
        <TabsContent value="one">First panel</TabsContent>
        <TabsContent value="two">Second panel</TabsContent>
      </Tabs>,
    );
    const first = screen.getByRole('tab', { name: 'One' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Second panel');
    expect(screen.queryByText('First panel')).not.toBeInTheDocument();
  });

  it('adds and dismisses an announced toast', async () => {
    function Trigger() {
      const { toast } = useToast();
      return <button onClick={() => toast({ description: 'Saved', durationMs: 0 })}>Notify</button>;
    }
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Notify' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('automatically dismisses a toast after its duration', () => {
    vi.useFakeTimers();
    try {
      function Trigger() {
        const { toast } = useToast();
        return <button onClick={() => toast({ description: 'Temporary', durationMs: 1000 })}>Notify</button>;
      }
      render(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
      expect(screen.getByRole('status')).toHaveTextContent('Temporary');
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears timers when a toast is replaced or the provider unmounts', () => {
    vi.useFakeTimers();
    try {
      function Trigger() {
        const { toast } = useToast();
        return <button onClick={() => toast({ id: 'same', description: 'Saved', durationMs: 1000 })}>Notify</button>;
      }
      const view = render(
        <ToastProvider>
          <Trigger />
        </ToastProvider>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
      expect(vi.getTimerCount()).toBe(1);
      act(() => vi.advanceTimersByTime(500));
      fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
      expect(vi.getTimerCount()).toBe(1);
      act(() => vi.advanceTimersByTime(500));
      expect(screen.getByRole('status')).toHaveTextContent('Saved');
      view.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
