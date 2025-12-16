const transactionRepository = require('../database/transaction.repository');
const cardRepository = require('../database/card.repository');
const userRepository = require('../database/user.repository');

class TransactionService {
    async createTransaction(userId, transactionData) {
      // Validate user exists
      const user = await userRepository.findById(userId);
      if (!user) {
        throw new Error('User not found');
      }
  
      // Validate card exists and belongs to user
      const card = await cardRepository.findById(transactionData.cardId);
      if (!card) {
        throw new Error('Card not found');
      }
      if (card.user_id !== userId) {
        throw new Error('Unauthorized: Card does not belong to user');
      }
  
      // Check card status
      if (card.card_status !== 'active') {
        throw new Error(`Card is ${card.card_status}. Cannot process transaction.`);
      }
  
      // Validate amount
      if (transactionData.amount <= 0) {
        throw new Error('Transaction amount must be greater than 0');
      }
      // Prepare transaction values
      const status = transactionData.status || 'pending';
      const transactionType = transactionData.transactionType || 'payment';

      // Create transaction
      const transaction = await transactionRepository.createTransaction({
        userId,
        cardId: transactionData.cardId,
        amount: transactionData.amount,
        merchantName: transactionData.merchantName,
        transactionType,
        status,
        description: transactionData.description,
      });

      // Update card balance if transaction completed
      if (status === 'completed') {
        await cardRepository.updateCard(card.id, {
          currentBalance: parseFloat(card.current_balance || 0) - parseFloat(transactionData.amount)
        });
      }

      return transaction;
    }
  

  
    async getTransactionById(transactionId, userId) {
      const transaction = await transactionRepository.findById(transactionId);
      
      if (!transaction) {
        throw new Error('Transaction not found');
      }
  
      if (transaction.user_id !== userId) {
        throw new Error('Unauthorized access to transaction');
      }
  
      return transaction;
    }
  
    async getUserTransactions(userId, filters = {}) {
      return await transactionRepository.findByUserId(userId, filters);
    }
  
    async getAllTransactions(filters = {}) {
      // Admin only
      return await transactionRepository.findAll(filters);
    }
  
    async deleteTransaction(transactionId, userId) {
      const transaction = await transactionRepository.findById(transactionId);
      
      if (!transaction) {
        throw new Error('Transaction not found');
      }
  
      if (transaction.user_id !== userId) {
        throw new Error('Unauthorized to delete this transaction');
      }
  
      // Only allow deletion of pending or failed transactions
      if (transaction.status === 'completed') {
        throw new Error('Cannot delete completed transactions');
      }
  
      return await transactionRepository.deleteTransaction(transactionId);
    }
  
    async getTransactionStats(userId) {
      return await transactionRepository.getStatsByUserId(userId);
    }

    async updateTransaction(transactionId, userId, updates = {}) {
      const transaction = await transactionRepository.findById(transactionId);

      if (!transaction) {
        throw new Error('Transaction not found');
      }

      if (transaction.user_id !== userId) {
        throw new Error('Unauthorized to update this transaction');
      }

      // Only allow updating status (e.g., pending -> cancelled/completed) and description
      const allowed = {};
      if (typeof updates.status === 'string') allowed.status = updates.status;
      if (typeof updates.description !== 'undefined') allowed.description = updates.description;

      if (Object.keys(allowed).length === 0) return transaction;

      const updated = await transactionRepository.updateTransaction(transactionId, allowed);

      // If status changed to completed, update card balance
      if (allowed.status === 'completed' && transaction.status !== 'completed') {
        const card = await cardRepository.findById(transaction.card_id);
        if (card) {
          await cardRepository.updateCard(card.id, {
            currentBalance: parseFloat(card.current_balance || 0) - parseFloat(transaction.amount)
          });
        }
      }

      return updated;
    }
  }
  
  module.exports = new TransactionService();