
const mongoose = require("mongoose");
const Deposit = require("../models/DepositModel");
const User = require("../models/UserModels");
const CoinTransaction = require("../models/CoinTransaction");
const { NAIRA_PER_COIN } = require("../utils/coinConversion");

const creditDeposit = async (reference) => {
    const session = await mongoose.startSession();

    let outcome;

    try {
        await session.withTransaction(async () => {
            const deposit = await Deposit.findOne({
                reference,
            }).session(session);

            if (!deposit) {
                throw new Error("Deposit not found");
            }

            // Already successfully credited
            if (deposit.status === "COMPLETED") {
                outcome = {
                    success: true,
                    alreadyCredited: true,
                    coins: deposit.creditedCoins,
                    deposit,
                };
                return;
            }

            // Another request is processing it
            if (deposit.status !== "PENDING") {
                outcome = {
                    success: false,
                    processing: deposit.status === "PROCESSING",
                    status: deposit.status,
                };
                return;
            }

            // Validate coin conversion
            const coins = deposit.expectedAmount / NAIRA_PER_COIN;

            if (!Number.isSafeInteger(coins) || coins <= 0) {
                throw new Error("Invalid coin conversion");
            }

            // Atomically claim the deposit
            const claimed = await Deposit.findOneAndUpdate(
                {
                    _id: deposit._id,
                    status: "PENDING",
                },
                {
                    $set: {
                        status: "PROCESSING",
                    },
                },
                {
                    new: true,
                    session,
                }
            );

            if (!claimed) {
                throw new Error("Deposit claim failed");
            }

            // Atomically increase wallet balance
            const updatedUser = await User.findByIdAndUpdate(
                deposit.user,
                {
                    $inc: {
                        coins,
                    },
                },
                {
                    new: true,
                    session,
                    runValidators: true,
                }
            );

            if (!updatedUser) {
                throw new Error("Wallet owner not found");
            }

            const balanceAfter = updatedUser.coins;
            const balanceBefore = balanceAfter - coins;

            // Create the unique payment transaction record
            await CoinTransaction.create(
                [
                    {
                        user: deposit.user,
                        amount: coins,
                        type: "DEPOSIT",
                        description: `Paystack deposit ${reference}`,
                        balanceBefore,
                        balanceAfter,
                        referenceId: reference,
                    },
                ],
                { session }
            );

            // Complete the deposit
            claimed.status = "COMPLETED";
            claimed.amount = deposit.expectedAmount;
            claimed.creditedCoins = coins;
            claimed.transactionReference = reference;
            claimed.paidAt = new Date();

            await claimed.save({ session });

            outcome = {
                success: true,
                alreadyCredited: false,
                coins,
                deposit: claimed,
            };
        });

        return outcome;

    } finally {
        await session.endSession();
    }
};

module.exports = creditDeposit;
