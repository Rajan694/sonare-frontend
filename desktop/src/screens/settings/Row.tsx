import React from 'react';
import Icon, { type IconName } from '../../components/ui/Icon';

export const Row = ({
  icon,
  label,
  desc,
  children,
}: {
  icon: IconName;
  label: string;
  desc?: string;
  children?: React.ReactNode;
}) => {
  return (
    <div className="lrow">
      <span className="icobox">
        <Icon name={icon} size={18} />
      </span>
      <span className="flex flex-col grow min-w-0 gap-0.5">
        <span className="text-body-m text-t1 font-medium">{label}</span>
        {desc && <span className="text-body-s text-t3">{desc}</span>}
      </span>
      {children}
    </div>
  );
};

export const chevron = <Icon name="chevron-right" size={16} className="text-t4 flex-none" />;
