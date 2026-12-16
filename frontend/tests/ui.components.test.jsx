import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DataTable } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';

describe('Core UI components', () => {
  it('renders loading, empty, error, and data rows inside DataTable', () => {
    const columns = [{ key: 'name', label: 'Name' }];
    const onRetry = vi.fn();

    const { rerender } = render(
      <DataTable columns={columns} rows={[]} loading={true} />
    );
    expect(screen.getByText(/Fetching records/i)).toBeInTheDocument();

    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        loading={false}
        emptyTitle="Nothing found"
      />
    );
    expect(screen.getByText('Nothing found')).toBeInTheDocument();

    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        loading={false}
        error="Network error"
        onRetry={onRetry}
      />
    );
    fireEvent.click(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <DataTable
        columns={columns}
        rows={[{ _id: '1', name: 'Hamburg Importers GmbH' }]}
        loading={false}
      />
    );
    expect(screen.getByText('Hamburg Importers GmbH')).toBeInTheDocument();
  });

  it('formats status badges and modal dialogs', () => {
    const onClose = vi.fn();
    render(
      <>
        <StatusBadge value="UNDER_REVIEW" />
        <Modal open={true} onClose={onClose} title="Inspect Findings">
          <p>Discrepancy body</p>
        </Modal>
      </>
    );
    expect(screen.getByText('UNDER REVIEW')).toBeInTheDocument();
    expect(screen.getByText('Inspect Findings')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close modal'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
