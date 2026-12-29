import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '../../services/api.js';

export const fetchCategories = createAsyncThunk(
  'catalog/fetchCategories',
  async (_, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/categories');
      return res.data.data.categories;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchProducts = createAsyncThunk(
  'catalog/fetchProducts',
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/products', { params });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const fetchProductDetail = createAsyncThunk(
  'catalog/fetchProductDetail',
  async (idOrSlug, { rejectWithValue }) => {
    try {
      const res = await apiClient.get(`/products/${encodeURIComponent(idOrSlug)}`);
      return res.data.data.product;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const initialState = {
  categories: [],
  products: [],
  pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
  selectedProduct: null,
  status: 'idle',
  detailStatus: 'idle',
  error: null,
};

const catalogSlice = createSlice({
  name: 'catalog',
  initialState,
  reducers: {
    clearSelectedProduct(state) {
      state.selectedProduct = null;
      state.detailStatus = 'idle';
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCategories.fulfilled, (state, action) => {
        state.categories = action.payload || [];
      })
      .addCase(fetchProducts.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchProducts.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.products = action.payload.products || [];
        state.pagination = action.payload.pagination || initialState.pagination;
      })
      .addCase(fetchProducts.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Unable to load products';
      })
      .addCase(fetchProductDetail.pending, (state) => {
        state.detailStatus = 'loading';
        state.error = null;
      })
      .addCase(fetchProductDetail.fulfilled, (state, action) => {
        state.detailStatus = 'succeeded';
        state.selectedProduct = action.payload;
      })
      .addCase(fetchProductDetail.rejected, (state, action) => {
        state.detailStatus = 'failed';
        state.selectedProduct = null;
        state.error = action.payload || 'Product not found';
      });
  },
});

export const { clearSelectedProduct } = catalogSlice.actions;
export default catalogSlice.reducer;
