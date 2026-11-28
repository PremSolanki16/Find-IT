import React, { useEffect, useState } from 'react';
import {
  getReceivedClaimsApi,
  getConversationsApi,
  updateClaimStatusApi,
  updateFoundNotificationStatusApi,
  completeFoundNotificationApi
} from '../../services/api';
import ClaimCard from '../../components/claims/ClaimCard';
import EmptyState from '../../components/common/EmptyState';
import './DashboardPages.css';

export const ReceivedClaims = () => {
const [receivedClaims, setReceivedClaims] = useState([]);
const [conversations, setConversations] = useState([]);
const [isLoading, setIsLoading] = useState(true);
const [error, setError] = useState('');

  // Fetch claims received by the logged-in finder
  useEffect(() => {
    const fetchReceivedClaims = async () => {
      try {
        setIsLoading(true);
        setError('');

        const response = await getReceivedClaimsApi();
        setReceivedClaims(response.claims || []);
      } catch (err) {
        setError(err.message || 'Failed to fetch received claims.');
      } finally {
        setIsLoading(false);
      }
    };

    fetchReceivedClaims();
  }, []);

  // Fetch conversations to connect accepted reports with their chats
  useEffect(() => {
    const fetchConversations = async () => {
      try {
        const response = await getConversationsApi();
        setConversations(response.conversations || []);
      } catch (err) {
        console.error('Failed to fetch conversations:', err);
      }
    };

    fetchConversations();
  }, []);


// Update ownership claims and found-item reports
const handleClaimStatusUpdate = async (id, status, note = '') => {
  try {
    const claim = receivedClaims.find((item) => item._id === id);

    if (!claim) return;

    let response;

    if (claim.flowType === 'found_notification') {
      if (status === 'completed') {
        response = await completeFoundNotificationApi(id);
      } else {
        response = await updateFoundNotificationStatusApi(id, status);
      }
    } else {
      response = await updateClaimStatusApi(id, status, note);
    }

    const updatedClaim = response.claim || response.notification;

    if (updatedClaim) {
      setReceivedClaims((previousClaims) =>
        previousClaims.map((item) =>
          item._id === id ? updatedClaim : item
        )
      );
    }
  } catch (err) {
    alert(err.message || 'Failed to update claim status.');
  }
};

  return (
    <div className="dash-subpage">
      <div className="subpage-header">
        <div>
          <h2 className="subpage-title">Received Claims & Found Reports</h2>
          <p className="subpage-desc">
            Review ownership claims submitted for your Found Items and reports from people who found your Lost Items.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p>Loading received claims...</p>
      ) : error ? (
        <p>{error}</p>
      ) : receivedClaims.length === 0 ? (
        <EmptyState
          icon="📥"
          title="No Received Claims Yet"
          message="When a community member identifies an item you posted and submits proof, it will appear here for your evaluation."
        />
      ) : (
        <div className="dash-cards-list">
          {receivedClaims.map((claim) => {
            const item = claim.itemId;
            const claimant = claim.claimantId;
            const conversation = conversations.find(
              (conversation) =>
                String(conversation.claimId?._id || conversation.claimId) ===
                String(claim._id)
            );

            return (
              <ClaimCard
                key={claim._id}
                claim={claim}
                item={item}
                claimant={claimant}
                isFinderView={true}
                conversationId={conversation?._id}
                onAccept={(id) => handleClaimStatusUpdate(id, 'accepted')}
                onReject={(id, note) => handleClaimStatusUpdate(id, 'rejected', note)}
                onComplete={(id) => handleClaimStatusUpdate(id, 'completed')}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReceivedClaims;

