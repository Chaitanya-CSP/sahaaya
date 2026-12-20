function BrandMark({ size = 36 }) {
  return (
    <img
      src="/favicon.svg"
      alt=""
      width={size}
      height={size}
      className="brand-mark-img"
      aria-hidden="true"
    />
  );
}

export default BrandMark;
