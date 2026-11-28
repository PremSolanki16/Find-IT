import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  getAllItemsApi,
  deleteItemApi,
  getReceivedFoundNotificationsApi,
  updateFoundNotificationStatusApi,
  completeFoundNotificationApi
} from '../../services/api';

import StatusBadge from '../../components/common/StatusBadge';
import Button from '../../components/common/Button';
import ConfirmationDialog from '../../components/common/ConfirmationDialog';
import EmptyState from '../../components/common/EmptyState';
import DataTable from '../../components/dashboard/DataTable';
import { PlusIcon, TrashIcon, EyeIcon } from '../../components/common/Icons';
import { formatDate, getCategoryLabel } from '../../utils/formatters';
import './DashboardPages.css';

export const MyLostItems = () => {
  const { currentUser } = useAuth();

  // Store items fetched from the backend
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');  
  const navigate = useNavigate();
  // Store people who have reported finding the user's Lost Items
  const [foundNotifications, setFoundNotifications] = useState([]);

  const [isNotificationsLoading, setIsNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState('');
  const [selectedHandoverNotification, setSelectedHandoverNotification] = useState(null);
  const [isCompletingHandover, setIsCompletingHandover] = useState(false);
  const [handoverError, setHandoverError] = useState('');
  // Track which found notification the owner wants to review
  const [selectedFoundNotification, setSelectedFoundNotification] = useState(null);
  const [foundNotificationAction, setFoundNotificationAction] = useState('');
  const [isUpdatingFoundNotification, setIsUpdatingFoundNotification] = useState(false);
  const [foundNotificationActionError, setFoundNotificationActionError] = useState('');

  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Fetch all items from the backend when the page loads
  useEffect(() => {
    const fetchItems = async () => {
      try {
        const response = await getAllItemsApi();
        setItems(response.items || []);
      } catch (error) {
        setFetchError(error.message || 'Failed to load items.');
      } finally {
        setIsLoading(false);
      }
    };

    fetchItems();
  }, []);

  // Fetch found notifications separately from the user's Lost Items
useEffect(() => {
  const fetchFoundNotifications = async () => {
    try {
      const response = await getReceivedFoundNotificationsApi();

      // Store the notifications returned by the backend
      setFoundNotifications(response.notifications || []);
    } catch (error) {
      setNotificationsError(
        error.message || 'Failed to load found notifications.'
      );
    } finally {
      setIsNotificationsLoading(false);
    }
  };

  fetchFoundNotifications();
}, []);

  // Filter items created by the logged-in user
  const myLostItems = items.filter(
    (item) =>
      item.createdBy?._id === currentUser?._id &&
      item.type === 'lost'
  );

  // Remove the selected item using the backend DELETE API
  const handleDeleteConfirm = async () => {
    if (!deleteTargetId) return;

    try {
      await deleteItemApi(deleteTargetId);

      // Remove the successfully deleted item from the displayed list
      setItems((currentItems) =>
        currentItems.filter((item) => item._id !== deleteTargetId)
      );

      setShowDeleteDialog(false);
      setDeleteTargetId(null);
      setDeleteError('');
    } catch (error) {
      setDeleteError(error.message || 'Failed to remove item.');
    }
  };

  // Accept or reject the selected found notification
const handleFoundNotificationAction = async () => {
  if (!selectedFoundNotification || !foundNotificationAction) return;

  setIsUpdatingFoundNotification(true);
  setFoundNotificationActionError('');

  try {
    // Send the owner's decision to the backend
    const response = await updateFoundNotificationStatusApi(
      selectedFoundNotification._id,
      foundNotificationAction
    );

    // Update the selected row without reloading the complete page
    setFoundNotifications((currentNotifications) =>
      currentNotifications.map((notification) =>
        notification._id === selectedFoundNotification._id
          ? {
              ...notification,
              ...(response.notification || {}),
              // Use the status saved by the backend, falling back to the requested status
status: response.notification?.status || foundNotificationAction
            }
          : notification
      )
    );

    setSelectedFoundNotification(null);
    setFoundNotificationAction('');
  } catch (error) {
    setFoundNotificationActionError(
      error.message || 'Failed to update the found notification.'
    );
  } finally {
    setIsUpdatingFoundNotification(false);
  }
};

const handleCompleteHandover = async () => {
  if (!selectedHandoverNotification) return;

  setIsCompletingHandover(true);
  setHandoverError('');

  try {
    const response = await completeFoundNotificationApi(
      selectedHandoverNotification._id
    );

    setFoundNotifications((currentNotifications) =>
      currentNotifications.map((notification) =>
        notification._id === selectedHandoverNotification._id
          ? {
              ...notification,
              status: response.claim?.status || 'completed',
            }
          : notification
      )
    );

    const itemId = selectedHandoverNotification.itemId?._id;

    setItems((currentItems) =>
      currentItems.map((item) =>
        item._id === itemId
          ? { ...item, status: 'returned' }
          : item
      )
    );

    setSelectedHandoverNotification(null);
  } catch (error) {
    setHandoverError(
      error.message || 'Failed to confirm item handover.'
    );
  } finally {
    setIsCompletingHandover(false);
  }
};

  const columns = [
    {
      header: 'Item',
      accessor: 'title',
      render: (row) => (
        <div className="table-item-cell">
          <img
            src={(row.imageUrls && row.imageUrls[0]) || 'https://images.unsplash.com/photo-1584438784894-089d6a62b8fa?auto=format&fit=crop&w=100&q=80'}
            alt={row.title}
            className="table-item-img"
          />
          <div className="table-item-text">
            <Link to={`/items/${row._id}`} className="table-item-title-link">
              {row.title}
            </Link>
            <span className="table-item-category">{getCategoryLabel(row.category)}</span>
          </div>
        </div>
      )
    },
    {
      header: 'Last Seen Location',
      accessor: 'locationName'
    },
    {
      header: 'Date Lost',
      accessor: 'eventDate',
      render: (row) => formatDate(row.eventDate)
    },
    {
      header: 'Status',
      accessor: 'status',
      render: (row) => <StatusBadge status={row.status} size="sm" />
    },
    {
      header: 'Reward',
      accessor: 'isRewardOffered',
      render: (row) => row.isRewardOffered ? <span className="reward-tag">Yes</span> : '—'
    },
    {
      header: 'Actions',
      render: (row) => (
        <div className="table-actions-cell">
          <Link to={`/items/${row._id}`}>
            <Button variant="ghost" size="sm" icon={<EyeIcon size={14} />}>
              View
            </Button>
          </Link>
          <Link to={`/report/lost/edit/${row._id}`}>
            <Button variant="ghost" size="sm">
              Edit
            </Button>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            icon={<TrashIcon size={14} />}
            onClick={() => {
              setDeleteError('');
              setDeleteTargetId(row._id);
              setShowDeleteDialog(true);
            }}
          >
            Remove
          </Button>
        </div>
      )
    }
  ];
// Columns used to display people who reported finding Lost Items

const foundNotificationColumns = [
  {
    header: 'Lost Item',
    render: (row) => row.itemId?.title || 'Item unavailable'
  },
  {
    header: 'Reported By',
    render: (row) => row.claimantId?.name || 'User unavailable'
  },
  {
    header: 'Date Reported',
    accessor: 'createdAt',
    render: (row) => formatDate(row.createdAt)
  },
  {
    header: 'Status',
    accessor: 'status',
    render: (row) => <StatusBadge status={row.status} size="sm" />
  },
  {
    header: 'Actions',
    render: (row) => (
      row.status === 'pending' ? (
        <div className="table-actions-cell">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSelectedFoundNotification(row);
              setFoundNotificationAction('accepted');
              setFoundNotificationActionError('');
            }}
          >
            Accept
          </Button>

          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              setSelectedFoundNotification(row);
              setFoundNotificationAction('rejected');
              setFoundNotificationActionError('');
            }}
          >
            Reject
          </Button>
        </div>
      ) : row.status === 'accepted' ? (
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            setSelectedHandoverNotification(row);
            setHandoverError('');
          }}
        >
          Confirm Handover
        </Button>
      ) : (
        '—'
      )
    )
  }
];

  return (
    <div className="dash-subpage">
      <div className="subpage-header">
        <div>
          <h2 className="subpage-title">My Lost Belongings</h2>
          <p className="subpage-desc">
            Manage active missing item notices you have published across the campus network.
          </p>
        </div>
        <Link to="/report/lost">
          <Button variant="danger" size="md" icon={<PlusIcon size={16} />}>
            Report New Lost Item
          </Button>
        </Link>
      </div>
{/* Incoming reports from people who found the user's Lost Items */}
<div className="found-notifications-section">
  <h3 className="subpage-title">People Who Found Your Items</h3>
  <p className="subpage-desc">
    Users who have reported finding one of your Lost Items will appear here.
  </p>

  {isNotificationsLoading ? (
    <p>Loading found notifications...</p>
  ) : notificationsError ? (
    <p>{notificationsError}</p>
  ) : foundNotifications.length === 0 ? (
    <p>No one has reported finding your Lost Items yet.</p>
  ) : (
    <DataTable
      columns={foundNotificationColumns}
      data={foundNotifications}
      searchable={false}
      emptyMessage="No found notifications available."
    />
  )}
</div>
      {deleteError && <p>{deleteError}</p>}
      {isLoading ? (
        <p>Loading your lost items...</p>
          ) : fetchError ? (
            <p>{fetchError}</p>
          ) : myLostItems.length === 0 ? (
            <EmptyState
              icon="🎒"
              title="No Lost Items Reported"
              message="You currently have no active lost item reports on FindIt."
              actionText="Report a Lost Item"
              onAction={() => navigate('/report/lost')}
            />
          ) : (
            <DataTable
              columns={columns}
              data={myLostItems}
              searchPlaceholder="Search my lost items..."
            />
          )}

      {/* Confirm the owner's decision about a found notification */}
      <ConfirmationDialog
        isOpen={Boolean(selectedFoundNotification)}
        title={
          foundNotificationAction === 'accepted'
            ? 'Accept Found Notification'
            : 'Reject Found Notification'
        }
        message={
          foundNotificationAction === 'accepted'
            ? 'Are you sure you want to accept this report? You will be able to communicate with the finder.'
            : 'Are you sure you want to reject this report?'
        }
        confirmText={
          foundNotificationAction === 'accepted' ? 'Accept' : 'Reject'
        }
        confirmVariant={
          foundNotificationAction === 'accepted' ? 'primary' : 'danger'
        }
        isLoading={isUpdatingFoundNotification}
        onConfirm={handleFoundNotificationAction}
        onCancel={() => {
          if (!isUpdatingFoundNotification) {
            setSelectedFoundNotification(null);
            setFoundNotificationAction('');
            setFoundNotificationActionError('');
          }
        }}
      >
        {foundNotificationActionError && (
          <p className="text-danger">{foundNotificationActionError}</p>
        )}
      </ConfirmationDialog>

      {/* Confirm physical handover of the lost item */}
      <ConfirmationDialog
        isOpen={Boolean(selectedHandoverNotification)}
        title="Confirm Item Handover"
        message="Have you physically received this item from the finder? Confirming will mark the Lost Item as returned."
        confirmText="Confirm Handover"
        confirmVariant="primary"
        isLoading={isCompletingHandover}
        onConfirm={handleCompleteHandover}
        onCancel={() => {
          if (!isCompletingHandover) {
            setSelectedHandoverNotification(null);
            setHandoverError('');
          }
        }}
      >
        {handoverError && (
          <p className="text-danger">{handoverError}</p>
        )}
      </ConfirmationDialog>

      <ConfirmationDialog
        isOpen={showDeleteDialog}
        title="Remove Lost Item Notice"
        message="Are you sure you want to remove this post? It will no longer be visible to campus finders."
        confirmText="Remove Post"
        confirmVariant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowDeleteDialog(false)}
      />
    </div>
  );
};

export default MyLostItems;

