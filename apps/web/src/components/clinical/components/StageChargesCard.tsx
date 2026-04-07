"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Checkbox } from "@visyx/ui/checkbox";
import { Input } from "@visyx/ui/input";
import { Label } from "@visyx/ui/label";

type StageChargesCardProps = {
  isInvoiceSettled: boolean;
  isActiveStepSaved: boolean;
  activeStepChargeTotal: number;
  chargeFee: boolean;
  chargeServiceName: string;
  chargeAmount: string;
  chargeQuantity: string;
  chargeNote: string;
  onChargeFeeChange: (checked: boolean) => void;
  onChargeServiceNameChange: (value: string) => void;
  onChargeAmountChange: (value: string) => void;
  onChargeQuantityChange: (value: string) => void;
  onChargeNoteChange: (value: string) => void;
};

export function StageChargesCard({
  isInvoiceSettled,
  isActiveStepSaved,
  activeStepChargeTotal,
  chargeFee,
  chargeServiceName,
  chargeAmount,
  chargeQuantity,
  chargeNote,
  onChargeFeeChange,
  onChargeServiceNameChange,
  onChargeAmountChange,
  onChargeQuantityChange,
  onChargeNoteChange,
}: StageChargesCardProps) {
  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="text-sm">Stage Charges</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isInvoiceSettled ? (
          <div className="rounded-md border bg-muted/40 p-3 text-sm">
            <p className="font-medium">Saved charge summary</p>
            <p className="text-muted-foreground">
              Total charged on this step: {activeStepChargeTotal}
            </p>
            <p className="text-muted-foreground">
              Invoice already settled; charges are locked.
            </p>
          </div>
        ) : (
          <>
            {isActiveStepSaved ? (
              <div className="rounded-md border bg-muted/40 p-3 text-sm">
                <p className="font-medium">
                  This step is saved. You can still edit the fee.
                </p>
                <p className="text-muted-foreground">
                  Current saved amount: {activeStepChargeTotal}
                </p>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <Checkbox
                checked={chargeFee}
                onCheckedChange={(v) => onChargeFeeChange(v === true)}
              />
              <span className="text-sm">Charge fee for this stage</span>
            </div>

            {chargeFee ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2 md:col-span-2">
                  <Label>Service/Item name</Label>
                  <Input
                    value={chargeServiceName}
                    onChange={(e) => onChargeServiceNameChange(e.target.value)}
                    placeholder="e.g. Consultation review"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Amount</Label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={chargeAmount}
                    onChange={(e) => onChargeAmountChange(e.target.value)}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Quantity</Label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={chargeQuantity}
                    onChange={(e) => onChargeQuantityChange(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Charge note (optional)</Label>
                  <Input
                    value={chargeNote}
                    onChange={(e) => onChargeNoteChange(e.target.value)}
                    placeholder="Reason or context for this charge"
                  />
                </div>
              </div>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
