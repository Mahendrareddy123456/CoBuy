import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '../../services/api.js';

export const fetchLivePools = createAsyncThunk(
  'pools/fetchLivePools',
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/pools', { params });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchMyPools = createAsyncThunk(
  'pools/fetchMyPools',
  async (_, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/pools/my');
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchPoolDetail = createAsyncThunk(
  'pools/fetchPoolDetail',
  async (idOrCode, { rejectWithValue }) => {
    try {
      const res = await apiClient.get(`/pools/${encodeURIComponent(idOrCode)}`);
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const initialState = {
  livePools: [],
  myPools: [],
  myParticipations: [],
  pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
  selectedDetail: null,
  status: 'idle',
  myStatus: 'idle',
  detailStatus: 'idle',
  error: null,
};

const poolSlice = createSlice({
  name: 'pools',
  initialState,
  reducers: {
    clearPoolDetail(state) {
      state.selectedDetail = null;
      state.detailStatus = 'idle';
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchLivePools.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchLivePools.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.livePools = action.payload.pools || [];
        state.pagination = action.payload.pagination || initialState.pagination;
      })
      .addCase(fetchLivePools.rejected, (state, action) => {
        state.status = 'failed';
        state.livePools = [];
        state.error = action.payload || 'Unable to load live pools';
      })
      .addCase(fetchMyPools.pending, (state) => {
        state.myStatus = 'loading';
      })
      .addCase(fetchMyPools.fulfilled, (state, action) => {
        state.myStatus = 'succeeded';
        state.myPools = action.payload.pools || [];
        state.myParticipations = action.payload.participations || [];
      })
      .addCase(fetchMyPools.rejected, (state, action) => {
        state.myStatus = 'failed';
        state.error = action.payload;
      })
      .addCase(fetchPoolDetail.pending, (state) => {
        state.detailStatus = 'loading';
        state.error = null;
      })
      .addCase(fetchPoolDetail.fulfilled, (state, action) => {
        state.detailStatus = 'succeeded';
        state.selectedDetail = action.payload;
      })
      .addCase(fetchPoolDetail.rejected, (state, action) => {
        state.detailStatus = 'failed';
        state.selectedDetail = null;
        state.error = action.payload || 'Pool not found';
      });
  },
});

export const { clearPoolDetail } = poolSlice.actions;
export default poolSlice.reducer;
