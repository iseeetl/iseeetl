// User model stand-in for timeline tests. The final read resolves the already authorized IDs.
module.exports = () => ({
  findOne: jest.fn(),
  find: jest.fn(({ _id: { $in } }) => ({
    select: () => ({
      lean: async () => $in.map((_id) => ({ _id, push_enabled: true })),
    }),
  })),
});
