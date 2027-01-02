// apps/web/components/auth/adminDashboard/sections/MedOrdersView.tsx
// ADMIN MED ORDERS view!!

import { Clinical } from "@firstline/shared/i18n/react";
import React, { useState } from "react";
import { clinicalDateOr } from "@firstline/shared/i18n";
import { Table } from "@/components/ui/Table/Table";
import { TableColumn } from "@/components/ui/Table/types";
import { Button } from "@/components/ui/button";
import { Loader2, ChevronDown, ChevronRight, Download } from "lucide-react";
import { useMedOrdersViewModel } from "./MedOrderViewModel";
import type { MedOrder, Medication } from "@/db/schema/medOrders";
import { medOrdersCsv } from "./medOrdersCsv";
import { OrderSheetCells, OrdersMissionBar, useOrdersMission } from "@/components/anesthesia-drugs/OrdersMission";

export default function MedOrdersView() {
  // The mission filter and the column On this mission's sheet (components/anesthesia-drugs/OrdersMission.tsx).
  const ofMission = useOrdersMission();
  const { medOrders, loadingMedOrders, hasMoreMedOrders, nextMedOrders, ordersOfEarlierFilter } =
    useMedOrdersViewModel(ofMission.missionId);

  const [visibleGroups, setVisibleGroups] = useState({
    patient: true,
    doctor: true,
    medications: true,
  });

  const toggleGroup = (group: keyof typeof visibleGroups) => {
    setVisibleGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const columns: TableColumn<MedOrder>[] = [
    {
      key: "orderDate",
      id: "orderDate",
      header: "D&T" + "",
      width: "w-32",
      render: (value) =>
        clinicalDateOr(
          new Date(value as Date).toLocaleString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            month: "2-digit",
            day: "2-digit",
            year: "2-digit",
          }),
          new Date(value as Date),
          "dateTime",
        ),
    },
    {
      key: "patientId",
      id: "patientId",
      header: "P. ID",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.patient,
    },
    {
      key: "patientName",
      id: "patientName",
      header: "Patient",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.patient,
    },
    {
      key: "patientCity",
      id: "patientCity",
      header: "City",
      width: "w-32",
      resizable: true,
      hidden: !visibleGroups.patient,
    },
    {
      key: "patientCountry",
      id: "patientCountry",
      header: "Country",
      width: "w-32",
      resizable: true,
      hidden: !visibleGroups.patient,
    },
    {
      key: "patientPhone",
      id: "patientPhone",
      header: "P. Phone",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.patient,
    },
    {
      key: "drId",
      id: "drId",
      header: "Dr. ID",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.doctor,
    },
    {
      key: "prescribingDr",
      id: "prescribingDr",
      header: "Dr",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.doctor,
    },
    {
      key: "doctorSpecialty",
      id: "doctorSpecialty",
      header: "Specialty",
      width: "w-32",
      resizable: true,
      hidden: !visibleGroups.doctor,
    },
    {
      key: "medications-diagnosis",
      id: "medications-diagnosis",
      header: "Diagnosis",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.doctor,
      render: (value, item: MedOrder) => {
        if (!item.medications?.length) return null;
        return (
          <div className="space-y-1">
            {item.medications.map((med: Medication, index: number) => (
              <div key={`${item.id}-diagnosis-${index}`} className="text-sm">
                {med.diagnosis}
                {index < item.medications.length - 1 && (
                  <hr className="border-border my-1" />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      key: "medications-name",
      id: "medications-name",
      header: "Medicine Name",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.medications,
      render: (value, item: MedOrder) => {
        if (!item.medications?.length) return null;
        return (
          <div className="space-y-1">
            {item.medications.map((med: Medication, index: number) => (
              <div key={`${item.id}-name-${index}`} className="text-sm">
                <Clinical>{med.medication}</Clinical>
                {index < item.medications.length - 1 && (
                  <hr className="border-border my-1" />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      // Only with a mission picked: what that mission's drugs sheet says, medicine by medicine.
      key: "medications-sheet",
      id: "medications-sheet",
      header: "On this mission's sheet",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.medications || ofMission.missionId === null,
      render: (value, item: MedOrder) => (
        <OrderSheetCells medications={item.medications} rows={ordersOfEarlierFilter ? [] : ofMission.rows} />
      ),
    },
    {
      key: "medications-dosage",
      id: "medications-dosage",
      header: "Dosage",
      width: "w-32",
      resizable: true,
      hidden: !visibleGroups.medications,
      render: (value, item: MedOrder) => {
        if (!item.medications?.length) return null;
        return (
          <div className="space-y-1">
            {item.medications.map((med: Medication, index: number) => (
              <div key={`${item.id}-dosage-${index}`} className="text-sm">
                <Clinical>{med.dosage}</Clinical>
                {index < item.medications.length - 1 && (
                  <hr className="border-border my-1" />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      key: "medications-frequency",
      id: "medications-frequency",
      header: "Frequency",
      width: "w-40",
      resizable: true,
      hidden: !visibleGroups.medications,
      render: (value, item: MedOrder) => {
        if (!item.medications?.length) return null;
        return (
          <div className="space-y-1">
            {item.medications.map((med: Medication, index: number) => (
              <div key={`${item.id}-frequency-${index}`} className="text-sm">
                {med.frequency}
                {index < item.medications.length - 1 && (
                  <hr className="border-border my-1" />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      key: "medications-quantity",
      id: "medications-quantity",
      header: "Quantity",
      width: "w-24",
      resizable: true,
      hidden: !visibleGroups.medications,
      render: (value, item: MedOrder) => {
        if (!item.medications?.length) return null;
        return (
          <div className="space-y-1">
            {item.medications.map((med: Medication, index: number) => (
              <div key={`${item.id}-quantity-${index}`} className="text-sm">
                <Clinical>{med.quantity}</Clinical>
                {index < item.medications.length - 1 && (
                  <hr className="border-border my-1" />
                )}
              </div>
            ))}
          </div>
        );
      },
    },
  ];

  const GroupToggleButton = ({
    group,
    label,
  }: {
    group: keyof typeof visibleGroups;
    label: string;
  }) => (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => toggleGroup(group)}
      className="mr-2 mb-2"
    >
      {visibleGroups[group] ? (
        <ChevronDown className="mr-2 h-4 w-4" />
      ) : (
        <ChevronRight className="mr-2 h-4 w-4" />
      )}
      {label}
    </Button>
  );

  if (loadingMedOrders && (!medOrders || medOrders.length === 0)) {
    return (
      <div className="flex justify-center items-center py-4">
        <Loader2 className="h-8 w-8 animate-spin text-foreground" />
      </div>
    );
  }

  const exportToCSV = () => {
    // Every order field, the order date and every medication field (medOrdersCsv.ts).
    const csvContent = medOrdersCsv(medOrders as unknown as MedOrder[]);

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", "med_orders.csv");
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  if (loadingMedOrders && (!medOrders || medOrders.length === 0)) {
    return (
      <div className="flex justify-center items-center py-4">
        <Loader2 className="h-8 w-8 animate-spin text-foreground" />
      </div>
    );
  }

  return (
    <div className="bg-background container mx-auto px-4 py-8">
      <OrdersMissionBar {...ofMission} />
      <div className="mb-4 flex flex-wrap items-center">
        <GroupToggleButton group="patient" label="Patient Info" />
        <GroupToggleButton group="doctor" label="Doctor Info" />
        <GroupToggleButton group="medications" label="Medications" />
        <Button
          onClick={exportToCSV}
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={!medOrders || medOrders.length === 0}
        >
          <Download className="mr-2 h-4 w-4" />
          Export CSV
        </Button>
      </div>
      {medOrders && medOrders.length > 0 ? (
        <div className="rounded-lg overflow-hidden border border-border">
          <Table
            data={medOrders as unknown as MedOrder[]}
            columns={columns}
            onRowClick={(item) => console.log("Clicked item:", item)}
            backgroundColor="card"
            textColor="foreground"
            borderColor="border"
            headerBackgroundColor="card"
            headerTextColor="foreground"
            stickyHeader={true}
          />
        </div>
      ) : (
        <p className="text-center py-4 text-foreground">
          No Medical Orders found.
        </p>
      )}

      {hasMoreMedOrders && (
        <div className="flex justify-center mt-4">
          <Button
            onClick={nextMedOrders}
            variant="secondary"
            className="flex items-center justify-center text-center py-4"
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </div>
      )}

      {loadingMedOrders && medOrders && medOrders.length > 0 && (
        <div className="flex justify-center items-center py-4">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      )}
    </div>
  );
}
