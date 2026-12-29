import { createSlice } from '@reduxjs/toolkit';

const initialState = {
  selectedCategory: 'all',
  location: 'All Locations',
  searchQuery: '',
  offerType: 'all',
  maxBudgetRupees: '',
  verifiedOnly: false,
  availableSlotsOnly: true,
  sortBy: 'expiring_soon',
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setCategory(state, action) {
      state.selectedCategory = action.payload;
    },
    setLocation(state, action) {
      state.location = action.payload;
    },
    setSearchQuery(state, action) {
      state.searchQuery = action.payload;
    },
    setOfferType(state, action) {
      state.offerType = action.payload;
    },
    setMaxBudgetRupees(state, action) {
      state.maxBudgetRupees = action.payload;
    },
    setVerifiedOnly(state, action) {
      state.verifiedOnly = Boolean(action.payload);
    },
    setAvailableSlotsOnly(state, action) {
      state.availableSlotsOnly = Boolean(action.payload);
    },
    setSortBy(state, action) {
      state.sortBy = action.payload;
    },
    resetFilters() {
      return initialState;
    },
  },
});

export const {
  setCategory,
  setLocation,
  setSearchQuery,
  setOfferType,
  setMaxBudgetRupees,
  setVerifiedOnly,
  setAvailableSlotsOnly,
  setSortBy,
  resetFilters,
} = uiSlice.actions;

export default uiSlice.reducer;
