import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PoolChatBox } from '../components/pool/PoolChatBox.jsx';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  socket: {
    connected: false,
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    connect: vi.fn(),
  },
}));

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: mocks.get,
    post: mocks.post,
  },
}));

vi.mock('../services/socket.js', () => ({
  getSocket: () => mocks.socket,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PoolChatBox', () => {
  test('shows waiting notice until a second participant joins', () => {
    render(
      <PoolChatBox poolId="507f1f77bcf86cd799439011" currentUserId="u1" participantCount={1} />
    );
    expect(screen.getByText(/unlocks automatically/i)).toBeInTheDocument();
    expect(mocks.get).not.toHaveBeenCalled();
  });

  test('loads messages and sends a new message between participants', async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: {
          messages: [
            {
              _id: 'm1',
              poolId: '507f1f77bcf86cd799439011',
              senderId: 'u2',
              senderName: 'Ravi',
              text: 'Ready to split!',
              createdAt: new Date().toISOString(),
            },
          ],
        },
      },
    });
    mocks.post.mockResolvedValue({
      data: {
        data: {
          message: {
            _id: 'm2',
            poolId: '507f1f77bcf86cd799439011',
            senderId: 'u1',
            senderName: 'Asha',
            text: 'Yes, let us lock it!',
            createdAt: new Date().toISOString(),
          },
        },
      },
    });

    render(
      <PoolChatBox poolId="507f1f77bcf86cd799439011" currentUserId="u1" participantCount={2} />
    );

    expect(await screen.findByText('Ready to split!')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/chat message/i), {
      target: { value: 'Yes, let us lock it!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send message/i }));

    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith('/pools/507f1f77bcf86cd799439011/messages', {
        text: 'Yes, let us lock it!',
      });
      expect(screen.getByText('Yes, let us lock it!')).toBeInTheDocument();
    });
  });
});
